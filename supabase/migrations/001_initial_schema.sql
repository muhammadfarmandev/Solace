-- Solace initial schema: profiles, personas, sessions, mood_checkins, memory_notes, notification_log
-- RLS enabled on all tables; trigger to create profile on auth.users insert

-- Profiles (extends auth.users)
CREATE TABLE profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  display_name TEXT,
  avatar_url TEXT,
  active_persona_id UUID,
  notification_preferences JSONB DEFAULT '{"email": true, "push": true}',
  push_subscription JSONB,
  timezone TEXT DEFAULT 'UTC',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Personas (AI companion configurations)
CREATE TABLE personas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  hume_config_id TEXT NOT NULL,
  personality_summary TEXT,
  voice_description TEXT,
  is_default BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add FK after personas exists
ALTER TABLE profiles
  ADD CONSTRAINT profiles_active_persona_id_fkey
  FOREIGN KEY (active_persona_id) REFERENCES personas(id);

-- Call sessions
CREATE TABLE sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  persona_id UUID REFERENCES personas(id),
  hume_chat_id TEXT UNIQUE,
  hume_chat_group_id TEXT,
  started_at TIMESTAMPTZ DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  duration_seconds INTEGER,
  summary TEXT,
  top_emotions JSONB,
  dominant_emotion TEXT,
  transcript JSONB,
  crisis_flagged BOOLEAN DEFAULT FALSE,
  processed BOOLEAN DEFAULT FALSE
);

CREATE INDEX sessions_user_id_idx ON sessions(user_id);
CREATE INDEX sessions_started_at_idx ON sessions(started_at DESC);

-- Mood check-ins
CREATE TABLE mood_checkins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  mood_score INTEGER CHECK (mood_score BETWEEN 1 AND 10),
  mood_label TEXT,
  note TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX mood_checkins_user_id_idx ON mood_checkins(user_id);
CREATE INDEX mood_checkins_created_at_idx ON mood_checkins(created_at DESC);

-- Long-term memory notes
CREATE TABLE memory_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  session_id UUID REFERENCES sessions(id),
  content TEXT NOT NULL,
  source TEXT DEFAULT 'auto',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX memory_notes_user_id_idx ON memory_notes(user_id);

-- Notification log
CREATE TABLE notification_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  type TEXT NOT NULL,
  channel TEXT NOT NULL,
  sent_at TIMESTAMPTZ DEFAULT NOW(),
  status TEXT DEFAULT 'sent'
);

CREATE INDEX notification_log_user_id_idx ON notification_log(user_id);

-- RLS: enable on all tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE personas ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE mood_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE memory_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_log ENABLE ROW LEVEL SECURITY;

-- Personas: public read (no user_id)
CREATE POLICY "Personas are viewable by everyone"
  ON personas FOR SELECT
  USING (true);

-- Profiles: users can read/update own row
CREATE POLICY "Users can view own profile"
  ON profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Users can update own profile"
  ON profiles FOR UPDATE
  USING (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
  ON profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

-- Sessions: own rows only
CREATE POLICY "Users can view own sessions"
  ON sessions FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own sessions"
  ON sessions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own sessions"
  ON sessions FOR UPDATE
  USING (auth.uid() = user_id);

-- Mood check-ins: own rows only
CREATE POLICY "Users can view own mood_checkins"
  ON mood_checkins FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own mood_checkins"
  ON mood_checkins FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Memory notes: own rows only
CREATE POLICY "Users can view own memory_notes"
  ON memory_notes FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own memory_notes"
  ON memory_notes FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Notification log: own rows only (backend inserts via service role)
CREATE POLICY "Users can view own notification_log"
  ON notification_log FOR SELECT
  USING (auth.uid() = user_id);

-- Trigger: create profile on auth.users insert
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'avatar_url'
  )
  ON CONFLICT (id) DO UPDATE SET
    display_name = COALESCE(EXCLUDED.display_name, profiles.display_name),
    avatar_url = COALESCE(EXCLUDED.avatar_url, profiles.avatar_url);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Stripe billing and entitlement fields
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS subscription_tier TEXT NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT,
  ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT,
  ADD COLUMN IF NOT EXISTS subscription_status TEXT NOT NULL DEFAULT 'inactive',
  ADD COLUMN IF NOT EXISTS calls_this_month INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS calls_month_start TIMESTAMPTZ NOT NULL DEFAULT date_trunc('month', now());

CREATE INDEX IF NOT EXISTS profiles_subscription_tier_idx ON profiles(subscription_tier);
CREATE INDEX IF NOT EXISTS profiles_stripe_customer_id_idx ON profiles(stripe_customer_id);

-- Idempotency and debugging for webhook events
CREATE TABLE IF NOT EXISTS stripe_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stripe_event_id TEXT UNIQUE NOT NULL,
  event_type TEXT NOT NULL,
  processed_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed personas (hume_config_id to be filled in Hume dashboard)
INSERT INTO personas (name, description, hume_config_id, personality_summary, voice_description, is_default)
VALUES
  ('Alex', 'Calm, grounding, minimal — good for anxiety', 'PLACEHOLDER_ALEX', 'Calm and grounding. Minimal and steady. Good for anxiety.', 'Warm, slow, steady', true),
  ('Jamie', 'Uplifting, motivational, energetic', 'PLACEHOLDER_JAMIE', 'Uplifting and motivational. Energetic and bright.', 'Bright, upbeat', false),
  ('Sam', 'Deep listener, reflective, gentle', 'PLACEHOLDER_SAM', 'Deep listener. Reflective and gentle.', 'Soft, measured', false),
  ('Morgan', 'Humorous, lighthearted, friendly', 'PLACEHOLDER_MORGAN', 'Humorous and lighthearted. Friendly and expressive.', 'Casual, expressive', false);

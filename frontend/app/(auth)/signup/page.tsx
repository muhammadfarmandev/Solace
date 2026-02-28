import Link from "next/link";
import { SignupForm } from "@/components/auth/SignupForm";

export default function SignupPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 p-4">
      <Link href="/" className="text-2xl font-semibold">
        Solace
      </Link>
      <h1 className="text-xl font-medium">Sign up</h1>
      <SignupForm />
    </main>
  );
}

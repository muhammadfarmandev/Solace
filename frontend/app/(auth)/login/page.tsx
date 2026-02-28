import Link from "next/link";
import { LoginForm } from "@/components/auth/LoginForm";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 p-4">
      <Link href="/" className="text-2xl font-semibold">
        Solace
      </Link>
      <h1 className="text-xl font-medium">Log in</h1>
      <LoginForm />
    </main>
  );
}

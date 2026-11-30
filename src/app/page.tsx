import { connection } from "next/server";
import App from "@/components/App";

export default async function Page() {
  // Dynamic rendering is required so every response gets a fresh CSP nonce.
  await connection();
  return <App />;
}

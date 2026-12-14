import WebPlanner from "./WebPlanner";

export default function Home() {
  const clerkEnabled = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
  return <WebPlanner clerkEnabled={clerkEnabled} />;
}

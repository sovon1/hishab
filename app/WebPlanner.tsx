"use client";
import { useClerk, useUser } from "@clerk/nextjs";
import Planner from "./Planner";

function ClerkAwarePlanner() {
  const { isLoaded, isSignedIn, user } = useUser();
  const clerk = useClerk();

  return (
    <Planner
      clerkUserId={isLoaded && isSignedIn ? (user?.id ?? null) : null}
      onClerkSignIn={() => {
        clerk.openSignIn();
      }}
      onClerkSignOut={async () => {
        if (isSignedIn) {
          await clerk.signOut();
        }
      }}
    />
  );
}

export default function WebPlanner({ clerkEnabled }: { clerkEnabled: boolean }) {
  if (!clerkEnabled) return <Planner />;
  return <ClerkAwarePlanner />;
}

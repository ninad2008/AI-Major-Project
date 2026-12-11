import { requirePageUser } from "@/lib/auth-session";
import { getDemoWorkspaceStatus } from "@/lib/demo-mode/manager";
import { WorkspaceShell } from "@/components/layout/workspace-shell";

export const dynamic = "force-dynamic";

export default async function AppWorkspaceLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser("/dashboard");
  const initialDemoStatus = await getDemoWorkspaceStatus(user.id);

  return (
    <WorkspaceShell
      user={{
        name: user.name,
        email: user.email,
        image: user.image,
      }}
      initialDemoStatus={initialDemoStatus}
    >
      {children}
    </WorkspaceShell>
  );
}

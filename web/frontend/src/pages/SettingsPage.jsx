import { PageHeading } from "../components/shell/AppShell";
import AccountSettings from "../components/dashboard/AccountSettings";

export default function SettingsPage() {
  return <>
    <PageHeading eyebrow="Votre compte VisionAssist" title="Paramètres du compte" description="Gérez vos informations personnelles et votre accès à VisionAssist." />
    <AccountSettings />
  </>;
}

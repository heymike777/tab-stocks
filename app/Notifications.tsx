export type NotificationsProps = {
  visible: boolean;
  onToken: (token: string | undefined) => void;
  onOpenAsset: (mint: string) => void;
};

export function Notifications(_props: NotificationsProps) {
  return null;
}

import { PERMISSION_CHANNEL_LABEL, type PermissionChannel } from '../permission-presentation'

/** O canal de uma permissão (aplicativo, portal web ou os dois), como chip. */
export function PermissionChannelBadge({ channel }: { channel: PermissionChannel }) {
  return (
    <span className="shrink-0 rounded-full border border-border bg-input px-2 py-0.5 text-[10px] font-bold text-text-muted">
      {PERMISSION_CHANNEL_LABEL[channel]}
    </span>
  )
}

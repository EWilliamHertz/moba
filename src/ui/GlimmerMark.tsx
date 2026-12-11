/** The official GlimmerFall multicolour mark, used on every screen. */
export function GlimmerMark({
  size = 44,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <img
      className={`glimmer-mark ${className}`.trim()}
      src="/images/glimmerfall-logo.png"
      width={size}
      height={size}
      alt="Glimmerfall"
      draggable={false}
    />
  );
}

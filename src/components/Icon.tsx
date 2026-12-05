import icons from "../data/icons.json";

export type IconName = keyof typeof icons;

const fallback = "<circle cx='12' cy='12' r='9'></circle>";

export function Icon({
  name,
  size = 18,
  strokeWidth = 2,
  className,
  title,
}: {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  className?: string;
  title?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      dangerouslySetInnerHTML={{ __html: icons[name] || fallback }}
    />
  );
}

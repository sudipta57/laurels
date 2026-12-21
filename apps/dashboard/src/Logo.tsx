import { logoSvg } from "@laurels/shared";

/** The laurel mark. The SVG is our own static markup from @laurels/shared. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return <span style={{ display: "inline-flex" }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: logoSvg({ size }) }} />;
}

export function Logo({ href = "/app/", onClick }: { href?: string; onClick?: (e: React.MouseEvent) => void }) {
  return (
    <a className="logo" href={href} onClick={onClick}>
      <LogoMark size={34} />
      <span>laurels</span>
    </a>
  );
}

export const MAX_SVG_BYTES = 256 * 1024;

export function svgProblems(svg: string): string[] {
  const problems: string[] = [];
  const bytes = new TextEncoder().encode(svg).byteLength;
  if (bytes > MAX_SVG_BYTES) problems.push(`svg is ${bytes} bytes, over ${MAX_SVG_BYTES}`);
  if (!/^<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(svg)) problems.push("does not start with an <svg> root in the SVG namespace");
  if (!/viewBox="[\d.\s-]+"/.test(svg)) problems.push("missing numeric viewBox");
  if (!svg.trimEnd().endsWith("</svg>")) problems.push("root element is not closed");
  if (/<script\b|<foreignObject\b|<iframe\b/i.test(svg)) problems.push("contains executable or embedded content");
  if (/\son[a-z]+\s*=/i.test(svg)) problems.push("contains an event handler attribute");
  if (/(?:href|src)\s*=\s*"(?!#)/i.test(svg)) problems.push("references an external resource");
  if (/url\(\s*['"]?(?!#)/i.test(svg)) problems.push("references an external url()");
  return problems;
}


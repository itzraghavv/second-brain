/** Completes an address typed without "https://", such as "example.com/post". */
export function completeUrl(typed: string): string {
  const text = typed.trim();
  if (text === "" || /^[a-z][a-z\d+.-]*:/i.test(text)) {
    // "localhost:3000" looks like it has a scheme, but a port always starts with a digit.
    if (!/^[^/:]+:\d/.test(text)) return text;
  }
  return `https://${text}`;
}

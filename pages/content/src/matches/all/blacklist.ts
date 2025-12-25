// URL blacklist checking functionality

/**
 * Check if a URL matches any pattern in the blacklist
 */
export function isUrlInBlacklist(url: string, blacklist: string[]): boolean {
  if (!blacklist || blacklist.length === 0) return false;

  try {
    const urlObj = new URL(url);
    const urlOrigin = urlObj.origin; // e.g., https://day30en.xingsuancn.com
    const urlPathname = urlObj.pathname; // e.g., /page

    return blacklist.some((pattern: string) => {
      try {
        const patternObj = new URL(pattern);
        const patternOrigin = patternObj.origin;
        const patternPathname = patternObj.pathname;

        // Match origin
        if (urlOrigin !== patternOrigin) return false;

        // If pattern ends with /, match all pages under that path
        if (patternPathname.endsWith("/")) {
          return (
            urlPathname.startsWith(patternPathname) ||
            urlPathname === patternPathname.slice(0, -1)
          );
        }

        // Otherwise, exact match
        return urlPathname === patternPathname;
      } catch (e) {
        // If pattern is not a valid URL, try simple string matching
        return url.startsWith(pattern);
      }
    });
  } catch (e) {
    console.error("Error checking blacklist:", e);
    return false;
  }
}

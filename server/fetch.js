// Downloads for widgets. Errors never include the address, because some addresses are private links.
export async function download(url, { what, timeoutSeconds = 30, ...options }) {
  let res;
  try {
    res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutSeconds * 1000) });
  } catch (err) {
    if (err.name === 'TimeoutError') throw new Error(`${what} took too long to answer`);
    if (err.code === 'ERR_INVALID_URL' || err.cause?.code === 'ERR_INVALID_URL') throw new Error(`${what} is not a valid link`);
    throw new Error(`${what} can't be reached`);
  }
  if (!res.ok) throw new Error(`${what} didn't open (error ${res.status})`);
  return res;
}

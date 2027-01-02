export default async function alwaysAccept() {
  return { action: "accept", reason: "Accepted without reading the issue." };
}

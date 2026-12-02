import type { LockedImage } from "./image-lock.js";

export const releaseSignerPattern =
  /^https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/\.github\/workflows\/[^@\s/]+@refs\/tags\/v\d+\.\d+\.\d+$/;

export function isReleaseAutomationSigner(signer: string): boolean {
  return releaseSignerPattern.test(signer);
}

export function assertReleaseAutomationImage(
  application: string,
  image: LockedImage,
): void {
  if (!isReleaseAutomationSigner(image.signer)) {
    throw new Error(
      `the image lock entry for ${application} is signed by ${image.signer}, which is not release automation (a workflow at a version tag). kore app up deploys only release-produced images: pass the lock attached to a release with --image-lock <file>. To run a source build locally use kore local up --environment local`,
    );
  }
}

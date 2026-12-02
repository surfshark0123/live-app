/**
 * S5 stub: face-blur hook. M1 marks applied without real vision work.
 * Swap implementation later; keep call site stable.
 */
export type FaceBlurInput = {
  photoUrl: string;
  photoContentType: string;
};

export type FaceBlurResult = {
  /** URI of blurred image (stub: same as input) */
  photoUrl: string;
  faceBlurApplied: boolean;
  stub: true;
};

export function applyFaceBlurStub(input: FaceBlurInput): FaceBlurResult {
  return {
    photoUrl: input.photoUrl,
    faceBlurApplied: true,
    stub: true,
  };
}

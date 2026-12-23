export function modelFamilyOf(model: string): string {
  return model.replace(/-\d+-\d+$/, "");
}

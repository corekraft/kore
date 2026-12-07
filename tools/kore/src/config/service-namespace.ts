export const serviceNamespace = (
  service: string,
  environment: string,
): string => `${service}--${environment}`;

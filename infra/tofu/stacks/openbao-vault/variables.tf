variable "vault_address" {
  type        = string
  description = "The address of the OpenBao server that this stack configures. There is no default, so a run names its target."
}

variable "kubernetes_host" {
  type        = string
  description = "The address of the Kubernetes API that the auth method trusts."
}

variable "kubernetes_ca_cert" {
  type        = string
  description = "The PEM certificate authority of the Kubernetes API. It is public, not a secret."
}

variable "kubernetes_auth_mount" {
  type        = string
  description = "The path of the Kubernetes auth method in OpenBao."
  default     = "kubernetes"
}

variable "service_account_name" {
  type        = string
  description = "The ServiceAccount name that the role accepts in every namespace."
  default     = "kore-secret-reader"
}

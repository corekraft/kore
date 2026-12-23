variable "vault_address" {
  description = "The address of the OpenBao that this stack applies to. The stack reads the name that OpenBao reports about itself, and it applies only when that name is the name committed in main.tf. The address alone does not decide the target."
  type        = string
}

variable "suborgs" {
  description = "The suborgs whose worker credentials the provider reads. Each entry is one suborg name. The list has no default, so a run without it refuses. An empty list renders an empty policy, which OpenBao refuses, so the apply fails and the policy stays as it was."
  type        = list(string)

  validation {
    condition     = alltrue([for suborg in var.suborgs : can(regex("^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$", suborg))])
    error_message = "Each suborg must be one DNS label: lowercase letters, digits and hyphens, at most 63 characters, such as `alpha-1`. A slash, a star or a plus is refused. Change the entry in the suborgs list."
  }
}

variable "role_name" {
  description = "The name of the Kubernetes-auth role that the credential provider logs in with. The provider's role setting names the same role."
  type        = string
  default     = "kore-credential-provider"
}

variable "policy_name" {
  description = "The name of the policy that the role grants to the token it issues."
  type        = string
  default     = "kore-credential-provider"
}

variable "kubernetes_auth_mount" {
  description = "The path of the Kubernetes auth method that the role is created in. The config that owns the auth method sets it up; this stack does not."
  type        = string
  default     = "kubernetes"
}

variable "service_account_name" {
  description = "The name of the ServiceAccount that the credential provider runs as. Identity set this name."
  type        = string
  default     = "credential-provider"
}

variable "service_account_namespace" {
  description = "The namespace of the ServiceAccount that the credential provider runs in. Identity set this namespace."
  type        = string
  default     = "kore-credential-provider"
}

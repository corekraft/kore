variable "vault_address" {
  description = "The address of the OpenBao that this stack applies to. The stack reads the name that OpenBao reports about itself, and it applies only when that name is the name committed in main.tf. The address alone does not decide the target."
  type        = string
}

variable "operator_token" {
  description = "The short-lived operator token that applies the stack. It is ephemeral: OpenTofu keeps it in memory only and never writes it to state or to a plan. apply.sh sends it through stdin, never as an argument, an environment variable or a file."
  type        = string
  sensitive   = true
  ephemeral   = true
}

variable "suborgs" {
  description = "The suborgs whose worker credentials the provider reads. Each entry is one suborg name. The list has no default, so a run without it refuses. An empty list renders one deny rule below kore-workers, so the apply revokes every suborg. apply.sh passes it from the file kore-nonprod.tfvars."
  type        = list(string)

  validation {
    condition     = alltrue([for suborg in var.suborgs : can(regex("^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$", suborg))])
    error_message = "Each suborg must be one DNS label: lowercase letters, digits and hyphens, at most 63 characters, such as `alpha-1`. A slash, a star or a plus is refused. Change the entry in the suborgs list."
  }
}

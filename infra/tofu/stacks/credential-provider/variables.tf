variable "vault_address" {
  description = "The address of the OpenBao that this stack applies to. The stack reads the name that OpenBao reports about itself, and it applies only when that name is expected_cluster_name. The address alone does not decide the target."
  type        = string
}

variable "expected_cluster_name" {
  description = "The cluster name that the OpenBao at vault_address must report. There is no default, so a run names it. It takes kore-local for the local cluster or kore-nonprod for the nonprod cluster, and no other value. The prod cluster name is refused on purpose."
  type        = string

  validation {
    condition     = contains(["kore-local", "kore-nonprod"], var.expected_cluster_name)
    error_message = "expected_cluster_name must be kore-local or kore-nonprod. An empty name, the prod name and every other name are refused. Set TF_VAR_expected_cluster_name to kore-nonprod for the nonprod cluster, or to kore-local for the local cluster."
  }
}

variable "suborgs" {
  description = "The suborgs whose worker credentials the provider reads. Each entry is one suborg name. The list has no default, so a run without it refuses. An empty list renders one deny rule below kore-workers, so the apply revokes every suborg."
  type        = list(string)

  validation {
    condition     = alltrue([for suborg in var.suborgs : can(regex("^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$", suborg))])
    error_message = "Each suborg must be one DNS label: lowercase letters, digits and hyphens, at most 63 characters, such as `alpha-1`. A slash, a star or a plus is refused. Change the entry in the suborgs list."
  }
}

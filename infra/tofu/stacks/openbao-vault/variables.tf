variable "vault_address" {
  type        = string
  description = "The address of the OpenBao server that this stack configures. The stack reads the name that OpenBao reports about itself, and it applies only when that name is expected_cluster_name. The address alone does not decide the target. There is no default, so a run names its target."
}

variable "expected_cluster_name" {
  type        = string
  description = "The cluster name that the OpenBao at vault_address must report. There is no default, so a run names it. It takes kore-local for the local cluster or kore-nonprod for the nonprod cluster, and no other value. The prod cluster name is refused on purpose."

  validation {
    condition     = contains(["kore-local", "kore-nonprod"], var.expected_cluster_name)
    error_message = "expected_cluster_name must be kore-local or kore-nonprod. An empty name, the prod name and every other name are refused. Set TF_VAR_expected_cluster_name to kore-nonprod for the nonprod cluster, or to kore-local for the local cluster."
  }
}

variable "kubernetes_ca_cert" {
  type        = string
  description = "The PEM certificate authority of the Kubernetes API. It is public, not a secret. There is no default, so a run names it, and the value is checked before an apply against the certificate that the cluster publishes."
}

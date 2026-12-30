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

variable "database_backups" {
  type        = bool
  description = "The flag database-backups. While it is true, the stack holds the signing policy and the kore-backup-dump-signing role, so the backup job can sign. The signing mount and its one ecdsa-p256 key are held while this flag or dump_signing_key_retained is true. The default is false, and the flag is off in every overlay. With this flag false and dump_signing_key_retained true, the plan removes the signing policy and role and keeps the mount and the key. With both false, a plan on a store that holds the key fails before any write, because the signing mount and its key have prevent_destroy, and the plan names the signing mount. OpenBao also refuses to delete the key. Nothing is removed. To retire the key, the owner decides in a new decision record; setting these variables does not retire it."
  default     = false
}

variable "dump_signing_key_retained" {
  type        = bool
  description = "Keeps the signing mount and its one key while the flag database-backups is false. Set it true only on a store that already holds those objects, in the same change that sets database-backups to false. The default is false, and it is off in every overlay. With it false and the flag false, the stack holds no signing object, so a fresh store gets none. With it false and the flag false on a store that holds the key, the plan fails before any write, because the mount and the key have prevent_destroy. With it true on a store that holds no key, the plan creates the mount and the key."
  default     = false
}

variable "vault_address" {
  type        = string
  description = "The address of the OpenBao server that this stack configures. The stack reads the name that OpenBao reports about itself, and it applies only when that name is kore-nonprod. The address alone does not decide the target. There is no default, so a run names its target."
}

variable "kubernetes_ca_cert" {
  type        = string
  description = "The PEM certificate authority of the Kubernetes API. It is public, not a secret. There is no default, so a run names it, and the value is checked before an apply against the certificate that the cluster publishes."
}

variable "openbao_snapshots" {
  type        = bool
  description = "The flag openbao-snapshots. While it is true, the stack holds the snapshot policy and the kore-openbao-snapshot role. The default is false, and the flag is off in every overlay."
  default     = false
}

variable "database_backups" {
  type        = bool
  description = "The flag database-backups. While it is true, the stack holds the signing mount, its one ecdsa-p256 key, the signing policy and the kore-backup-dump-signing role. The default is false, and the flag is off in every overlay. After the flag was true, a plan with it false fails before any write, because the signing mount and its key have prevent_destroy, and the plan names the signing mount. OpenBao also refuses to delete the key. Nothing is removed. Keep the flag true. To retire the key, the owner decides in a new decision record; setting this flag false does not retire it."
  default     = false
}

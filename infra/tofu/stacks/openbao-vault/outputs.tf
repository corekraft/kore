output "dump_signing_public_keys" {
  description = "The public keys of all versions of the signing key backup-dump. The value is a list of strings, one PEM public key for each key version, sorted by the text of each key. It holds no version number. A restore accepts a signature that one listed key verifies. A person with the right to apply copies the list into a reviewed pull request, and the restore reads it from git. It is an empty list while the flag database-backups is off."
  value       = var.database_backups ? sort([for key in vault_transit_secret_backend_key.dump_signing[0].keys : key.public_key]) : []
}

output "bucket_name" {
  description = "The backup bucket's name, the bucket that the vps overlay's off-host backup target names once it is declared."
  value       = cloudflare_r2_bucket.backups.name
}

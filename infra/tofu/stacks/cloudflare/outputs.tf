
output "zone_id" {
  description = "The imported zone's id, the value of KORE_CLOUDFLARE_ZONE_ID in the owner-only run-time file."
  value       = cloudflare_zone.platform.id
}

output "wildcard_record_names" {
  description = "The names of the three wildcard A records, one at each depth under the platform domain: the suborg, nonprod, and the suborg under nonprod. Each publishes the run-time address."
  value = [
    cloudflare_dns_record.wildcard_platform.name,
    cloudflare_dns_record.wildcard_nonprod.name,
    cloudflare_dns_record.wildcard_platform_nonprod.name,
  ]
}

output "ds_record" {
  description = "The full DS record for the zone's DNSSEC key; enter it at the registrar when the registrar does not publish it."
  value       = cloudflare_zone_dnssec.platform.ds
}

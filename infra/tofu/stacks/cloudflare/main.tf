
provider "cloudflare" {}

resource "cloudflare_zone" "platform" {
  account = {
    id = var.cloudflare_account_id
  }
  name = var.platform_domain
  type = "full"

  lifecycle {
    prevent_destroy = true
  }
}

resource "cloudflare_zone_dnssec" "platform" {
  zone_id = cloudflare_zone.platform.id
  status  = "active"
}

resource "cloudflare_dns_record" "apex_address" {
  zone_id = cloudflare_zone.platform.id
  name    = "@"
  type    = "A"
  content = var.public_ipv4
  ttl     = 300
  proxied = false
}

resource "cloudflare_dns_record" "wildcard_platform" {
  zone_id = cloudflare_zone.platform.id
  name    = "*.${var.suborg_label}"
  type    = "A"
  content = var.public_ipv4
  ttl     = 300
  proxied = false
}

resource "cloudflare_dns_record" "wildcard_nonprod" {
  zone_id = cloudflare_zone.platform.id
  name    = "*.${var.nonprod_label}"
  type    = "A"
  content = var.public_ipv4
  ttl     = 300
  proxied = false
}

resource "cloudflare_dns_record" "wildcard_platform_nonprod" {
  zone_id = cloudflare_zone.platform.id
  name    = "*.${var.suborg_label}.${var.nonprod_label}"
  type    = "A"
  content = var.public_ipv4
  ttl     = 300
  proxied = false
}

resource "cloudflare_dns_record" "apex_null_mx" {
  zone_id  = cloudflare_zone.platform.id
  name     = "@"
  type     = "MX"
  content  = "."
  priority = 0
  ttl      = 300
  proxied  = false
}

resource "cloudflare_dns_record" "apex_spf" {
  zone_id = cloudflare_zone.platform.id
  name    = "@"
  type    = "TXT"
  content = "v=spf1 -all"
  ttl     = 300
  proxied = false
}

resource "cloudflare_dns_record" "dmarc" {
  zone_id = cloudflare_zone.platform.id
  name    = "_dmarc"
  type    = "TXT"
  content = "v=DMARC1; p=reject"
  ttl     = 300
  proxied = false
}

resource "cloudflare_dns_record" "apex_caa_issue" {
  zone_id = cloudflare_zone.platform.id
  name    = "@"
  type    = "CAA"
  data = {
    flags = 0
    tag   = "issue"
    value = "letsencrypt.org"
  }
  ttl     = 300
  proxied = false
}

resource "cloudflare_dns_record" "apex_caa_issuewild" {
  zone_id = cloudflare_zone.platform.id
  name    = "@"
  type    = "CAA"
  data = {
    flags = 0
    tag   = "issuewild"
    value = "letsencrypt.org"
  }
  ttl     = 300
  proxied = false
}

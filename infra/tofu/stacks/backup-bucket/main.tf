provider "cloudflare" {}

resource "cloudflare_r2_bucket" "backups" {
  account_id = var.cloudflare_account_id
  name       = "kore-backups"

  lifecycle {
    prevent_destroy = true
  }
}

resource "cloudflare_r2_bucket_lock" "backups" {
  account_id  = var.cloudflare_account_id
  bucket_name = cloudflare_r2_bucket.backups.name
  rules = [
    {
      id      = "keep-every-object-13-days"
      enabled = true
      prefix  = ""
      condition = {
        type            = "Age"
        max_age_seconds = 1123200
      }
    }
  ]
}

resource "cloudflare_r2_bucket_lifecycle" "backups" {
  account_id  = var.cloudflare_account_id
  bucket_name = cloudflare_r2_bucket.backups.name
  rules = [
    {
      id      = "expire-after-14-days"
      enabled = true
      conditions = {
        prefix = ""
      }
      delete_objects_transition = {
        condition = {
          type    = "Age"
          max_age = 1209600
        }
      }
      abort_multipart_uploads_transition = {
        condition = {
          type    = "Age"
          max_age = 86400
        }
      }
    }
  ]
}

resource "cloudflare_r2_bucket" "nonprod_backups" {
  account_id = var.cloudflare_account_id
  name       = "kore-backups-nonprod"

  lifecycle {
    prevent_destroy = true
  }
}

resource "cloudflare_r2_bucket_lock" "nonprod_backups" {
  account_id  = var.cloudflare_account_id
  bucket_name = cloudflare_r2_bucket.nonprod_backups.name
  rules = [
    {
      id      = "keep-every-object-13-days"
      enabled = true
      prefix  = ""
      condition = {
        type            = "Age"
        max_age_seconds = 1123200
      }
    }
  ]
}

resource "cloudflare_r2_bucket_lifecycle" "nonprod_backups" {
  account_id  = var.cloudflare_account_id
  bucket_name = cloudflare_r2_bucket.nonprod_backups.name
  rules = [
    {
      id      = "expire-after-14-days"
      enabled = true
      conditions = {
        prefix = ""
      }
      delete_objects_transition = {
        condition = {
          type    = "Age"
          max_age = 1209600
        }
      }
      abort_multipart_uploads_transition = {
        condition = {
          type    = "Age"
          max_age = 86400
        }
      }
    }
  ]
}

resource "cloudflare_r2_bucket" "stage_ledger" {
  account_id = var.cloudflare_account_id
  name       = "kore-stage-ledger"

  lifecycle {
    prevent_destroy = true
  }
}

resource "cloudflare_r2_bucket_lock" "stage_ledger" {
  account_id  = var.cloudflare_account_id
  bucket_name = cloudflare_r2_bucket.stage_ledger.name
  rules = [
    {
      id      = "keep-every-object-13-days"
      enabled = true
      prefix  = ""
      condition = {
        type            = "Age"
        max_age_seconds = 1123200
      }
    }
  ]
}

resource "cloudflare_r2_bucket_lifecycle" "stage_ledger" {
  account_id  = var.cloudflare_account_id
  bucket_name = cloudflare_r2_bucket.stage_ledger.name
  rules = [
    {
      id      = "expire-after-14-days"
      enabled = true
      conditions = {
        prefix = ""
      }
      delete_objects_transition = {
        condition = {
          type    = "Age"
          max_age = 1209600
        }
      }
      abort_multipart_uploads_transition = {
        condition = {
          type    = "Age"
          max_age = 86400
        }
      }
    }
  ]
}

resource "cloudflare_r2_bucket" "flagger_backups" {
  account_id = var.cloudflare_account_id
  name       = "kore-flagger-backups"

  lifecycle {
    prevent_destroy = true
  }
}

resource "cloudflare_r2_bucket_lock" "flagger_backups" {
  account_id  = var.cloudflare_account_id
  bucket_name = cloudflare_r2_bucket.flagger_backups.name
  rules = [
    {
      id      = "keep-every-object-13-days"
      enabled = true
      prefix  = ""
      condition = {
        type            = "Age"
        max_age_seconds = 1123200
      }
    }
  ]
}

resource "cloudflare_r2_bucket_lifecycle" "flagger_backups" {
  account_id  = var.cloudflare_account_id
  bucket_name = cloudflare_r2_bucket.flagger_backups.name
  rules = [
    {
      id      = "expire-after-14-days"
      enabled = true
      conditions = {
        prefix = ""
      }
      delete_objects_transition = {
        condition = {
          type    = "Age"
          max_age = 1209600
        }
      }
      abort_multipart_uploads_transition = {
        condition = {
          type    = "Age"
          max_age = 86400
        }
      }
    }
  ]
}

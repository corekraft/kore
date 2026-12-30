variable "vault_address" {
  description = "The address of the local OpenBao. The stack reads the name that OpenBao reports about itself, and it applies only when that name is expected_cluster_name."
  type        = string
}

variable "expected_cluster_name" {
  description = "The cluster name that the OpenBao at vault_address must report. This stack takes kore-local only. Every other name is refused, so the made-up role never reaches another cluster."
  type        = string

  validation {
    condition     = var.expected_cluster_name == "kore-local"
    error_message = "expected_cluster_name must be kore-local. The made-up role exists only on the local cluster. Set TF_VAR_expected_cluster_name to kore-local, and to no other name."
  }
}

variable "made_up_value" {
  description = "The made-up value that names the secret path of the role. It must start with made-up-, and the program refuses any other value."
  type        = string

  validation {
    condition     = can(regex("^made-up-[a-z0-9-]+$", var.made_up_value))
    error_message = "made_up_value must start with made-up- and hold only lowercase letters, digits and hyphens, such as made-up-payments. Any other value is refused."
  }
}

variable "suborgs" {
  description = "The two suborgs whose made-up path the role may create. The list has no default, so a run without it refuses."
  type        = list(string)

  validation {
    condition     = length(var.suborgs) == 2
    error_message = "suborgs must name exactly two suborgs, such as [\"acme\", \"globex\"]. The made-up role creates one path in each of them, and no other."
  }
}

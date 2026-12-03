
variable "environment" {
  description = "Name of the Kore environment this stack serves."
  type        = string
  default     = "managed-example"
}

resource "null_resource" "contract" {
  triggers = {
    environment = var.environment
  }
}

output "environment" {
  description = "Environment the stack serves; the contract surface for future modules."
  value       = var.environment
}

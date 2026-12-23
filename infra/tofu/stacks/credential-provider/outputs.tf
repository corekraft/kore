output "role_name" {
  description = "The Kubernetes-auth role of the credential provider, the role that its settings name."
  value       = vault_kubernetes_auth_backend_role.credential_provider.role_name
}

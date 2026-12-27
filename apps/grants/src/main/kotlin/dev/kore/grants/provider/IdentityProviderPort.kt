package dev.kore.grants.provider

interface IdentityProviderPort {
    fun grantScopes(caller: String, provider: String, component: String, scopes: Set<String>)

    fun revokeScopes(caller: String, provider: String, component: String)
}

data class ProviderCall(
    val operation: String,
    val caller: String,
    val provider: String,
    val component: String,
    val scopes: Set<String> = emptySet(),
)

class RecordingIdentityProvider : IdentityProviderPort {
    val calls = mutableListOf<ProviderCall>()

    override fun grantScopes(caller: String, provider: String, component: String, scopes: Set<String>) {
        calls += ProviderCall("grant", caller, provider, component, scopes)
    }

    override fun revokeScopes(caller: String, provider: String, component: String) {
        calls += ProviderCall("revoke", caller, provider, component)
    }
}

package dev.kore.lanes.security

class FakeAuthorizer : Authorizer {
    private val grants = mutableMapOf<String, Set<String>>()

    fun grant(token: String, scopes: Set<String>) {
        grants[token] = scopes
    }

    fun clear() {
        grants.clear()
    }

    override fun scopesOf(token: String): Set<String>? = grants[token]
}

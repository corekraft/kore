package dev.kore.lanes.security

class FakeAuthorizer : Authorizer {
    private val grants = mutableMapOf<String, AuthorizedToken>()

    fun grant(token: String, identity: String, scopes: Set<String>) {
        grants[token] = AuthorizedToken(identity, scopes)
    }

    fun clear() {
        grants.clear()
    }

    override fun authorize(token: String): AuthorizedToken? = grants[token]
}

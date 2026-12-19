package dev.kore.grants.service

interface GrantStore {
    fun saveRequest(request: GrantRequest)

    fun findRequest(id: String): GrantRequest?

    fun listRequests(): List<GrantRequest>

    fun saveGrant(grant: Grant)

    fun findGrant(id: String): Grant?

    fun removeGrant(id: String)
}

class InMemoryGrantStore : GrantStore {
    private val requests = linkedMapOf<String, GrantRequest>()
    private val grants = mutableMapOf<String, Grant>()

    override fun saveRequest(request: GrantRequest) {
        requests[request.id] = request
    }

    override fun findRequest(id: String): GrantRequest? = requests[id]

    override fun listRequests(): List<GrantRequest> = requests.values.toList()

    override fun saveGrant(grant: Grant) {
        grants[grant.id] = grant
    }

    override fun findGrant(id: String): Grant? = grants[id]

    override fun removeGrant(id: String) {
        grants.remove(id)
    }
}

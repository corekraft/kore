package dev.kore.grants.service

interface GrantStore {
    fun saveRequest(request: GrantRequest)

    fun saveRequestIfVersion(request: GrantRequest, expectedVersion: Int): Boolean

    fun findRequest(id: String): GrantRequest?

    fun listRequests(): List<GrantRequest>

    fun bindKey(key: String, requestId: String)

    fun findRequestByKey(key: String): GrantRequest?

    fun saveGrant(grant: Grant)

    fun findGrant(id: String): Grant?

    fun removeGrant(id: String)
}

class InMemoryGrantStore : GrantStore {
    private val requests = linkedMapOf<String, GrantRequest>()
    private val requestIdByKey = mutableMapOf<String, String>()
    private val grants = mutableMapOf<String, Grant>()

    override fun saveRequest(request: GrantRequest) {
        requests[request.id] = request
    }

    @Synchronized
    override fun saveRequestIfVersion(request: GrantRequest, expectedVersion: Int): Boolean {
        val stored = requests[request.id] ?: return false
        if (stored.version != expectedVersion) return false
        requests[request.id] = request
        return true
    }

    override fun findRequest(id: String): GrantRequest? = requests[id]

    override fun listRequests(): List<GrantRequest> = requests.values.toList()

    override fun bindKey(key: String, requestId: String) {
        requestIdByKey[key] = requestId
    }

    override fun findRequestByKey(key: String): GrantRequest? = requestIdByKey[key]?.let { requests[it] }

    override fun saveGrant(grant: Grant) {
        grants[grant.id] = grant
    }

    override fun findGrant(id: String): Grant? = grants[id]

    override fun removeGrant(id: String) {
        grants.remove(id)
    }
}

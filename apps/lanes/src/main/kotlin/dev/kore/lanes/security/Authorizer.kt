package dev.kore.lanes.security

fun interface Authorizer {
    fun scopesOf(token: String): Set<String>?
}

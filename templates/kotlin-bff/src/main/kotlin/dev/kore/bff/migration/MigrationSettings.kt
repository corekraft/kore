package dev.kore.bff.migration

import org.postgresql.ds.PGSimpleDataSource
import javax.sql.DataSource

class MigrationSettings(
    val host: String,
    val port: Int,
    val database: String,
    val username: String,
    private val password: String,
    val sslMode: String,
) {
    fun password(): String = password

    fun dataSource(): DataSource =
        PGSimpleDataSource().also {
            it.setServerName(host)
            it.setPortNumber(port)
            it.setDatabaseName(database)
            it.setUser(username)
            it.setPassword(password)
            it.setSslMode(sslMode)
        }

    override fun toString(): String =
        "MigrationSettings(host=$host, port=$port, database=$database, username=$username, sslMode=$sslMode, password=***)"

    companion object {
        fun from(lookup: (String) -> String?): MigrationSettings =
            MigrationSettings(
                host = required(lookup, "PGHOST"),
                port = port(required(lookup, "PGPORT")),
                database = required(lookup, "PGDATABASE"),
                username = required(lookup, "PGUSER"),
                password = required(lookup, "PGPASSWORD"),
                sslMode = required(lookup, "PGSSLMODE"),
            )

        private fun port(value: String): Int =
            value.toIntOrNull()
                ?: error(
                    "PGPORT must be a whole number, not \"$value\"; the platform Job sets it",
                )

        private fun required(
            lookup: (String) -> String?,
            variable: String,
        ): String =
            lookup(variable)?.takeIf { it.isNotBlank() }
                ?: error(
                    "$variable is not set; the migrate command needs PGHOST, PGPORT, PGDATABASE, " +
                        "PGUSER, PGPASSWORD and PGSSLMODE, which the platform Job sets",
                )
    }
}

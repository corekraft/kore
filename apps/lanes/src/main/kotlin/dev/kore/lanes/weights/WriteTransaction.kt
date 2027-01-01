package dev.kore.lanes.weights

import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.transaction.support.TransactionTemplate

interface WriteTransaction {
    fun <T> run(work: () -> T): T
}

object WithoutTransaction : WriteTransaction {
    override fun <T> run(work: () -> T): T = work()
}

class DatabaseTransaction(private val jdbc: JdbcTemplate) : WriteTransaction {
    private val template: TransactionTemplate by lazy {
        val dataSource = jdbc.dataSource
            ?: throw IllegalStateException(
                "A weight and its audit entry need one database transaction, but the JdbcTemplate has no DataSource. Set the Lanes database, or use a JdbcTemplate with a DataSource.",
            )
        TransactionTemplate(DataSourceTransactionManager(dataSource))
    }

    override fun <T> run(work: () -> T): T = template.execute { work() }!!
}

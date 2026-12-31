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

class DatabaseTransaction(jdbc: JdbcTemplate) : WriteTransaction {
    private val template = TransactionTemplate(DataSourceTransactionManager(jdbc.dataSource!!))

    override fun <T> run(work: () -> T): T = template.execute { work() }!!
}

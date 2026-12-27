package dev.kore.flagger.persistence

import org.jdbi.v3.core.Jdbi
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.datasource.TransactionAwareDataSourceProxy
import javax.sql.DataSource

@Configuration
class JdbiConfig {
    @Bean
    fun jdbi(dataSource: DataSource): Jdbi = Jdbi.create(TransactionAwareDataSourceProxy(dataSource))
}

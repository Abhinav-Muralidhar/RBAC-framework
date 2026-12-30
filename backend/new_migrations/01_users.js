/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
    await knex.schema.createTable('users', (table) => {
        table.bigIncrements('id').primary();
        table.bigInteger('role_id').notNullable();
        table.index('role_id');
        table.string('username').notNullable();
        table.text('password').notNullable();
        table
            .string('status')
            .notNullable()
            .defaultTo('active')
            .checkIn(['active', 'inactive']);
        table.string('first_name');
        table.string('last_name').notNullable();
        table.string('department');
        table.bigInteger('reports_to_user_id').references('id').inTable('users').onDelete('SET NULL');
        table.string('primary_email').notNullable();
        table.string('default_landing_page');
        table.text('signature');
    })
}
exports.down = async function (knex) {
    await knex.schema.dropTableIfExists('users');
}

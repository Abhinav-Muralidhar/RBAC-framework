/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
    await knex.schema.createTable('settings', (table) => {
        table.bigIncrements('id').primary();
        table.string('company_name').notNullable();
        table.string('company_logo').notNullable();
        table.text('address').notNullable();
        table.string('name').notNullable();
        table.string('host').notNullable();
        table.integer('port').notNullable();
        table.string('username').notNullable();
        table.string('password').notNullable();
        table.string('encryption').notNullable().checkIn(['none', 'ssl', 'tls']);
        table.string('from_email').notNullable();
        table.string('from_name').notNullable();
        table.string('reply_to_email');
        table.json('additional_settings');
        table.timestamp('created_at').defaultTo(knex.fn.now());
        table.bigInteger('created_by').references('id').inTable('users').onDelete('SET NULL');
        table.timestamp('updated_at');
        table.bigInteger('updated_by').references('id').inTable('users').onDelete('SET NULL');
        table.integer('version').notNullable().defaultTo(1);
    })
}

exports.down = async function (knex) {
    await knex.schema.dropTableIfExists('settings');
}


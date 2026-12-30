/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
    await knex.schema.createTable('roles', (table) => {
        table.bigIncrements('id').primary();
        table.string('name').notNullable();
        table.string('code').notNullable();
        table.text('description');
        table.bigInteger('parent_role_id').references('id').inTable('roles');
        table.boolean('is_active').notNullable().defaultTo(true);
        table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        table.bigInteger('created_by').references('id').inTable('users').onDelete('SET NULL');
        table.timestamp('updated_at');
        table.bigInteger('updated_by').references('id').inTable('users').onDelete('SET NULL');
        table.integer('version').notNullable().defaultTo(1);
        table.unique('code');
        table.index('parent_role_id');
        table.index(['is_active', 'parent_role_id']);
        table.check(
            '?? IS NULL OR ?? <> ??',
            ['parent_role_id', 'parent_role_id', 'id']
        );

    });

    await knex.schema.alterTable('users', (table) => {
        table.foreign('role_id').references('id').inTable('roles').onDelete('RESTRICT');
    });
}

exports.down = async function (knex) {
    await knex.schema.alterTable('users', (table) => {
        table.dropForeign('role_id');
    });
    await knex.schema.dropTableIfExists('roles');
};

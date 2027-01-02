/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
    await knex.schema.createTable('sharing_rules', (table) => {
        table.bigInteger('module_id').notNullable().primary().references('id').inTable('modules').onDelete('RESTRICT');
        table.boolean('user_sharing_enabled').notNullable().defaultTo(false);
        table.boolean('role_hierarchy_enabled').notNullable().defaultTo(false);
        table.boolean('group_sharing_enabled').notNullable().defaultTo(false);
        table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        table.bigInteger('created_by').references('id').inTable('users').onDelete('SET NULL');
        table.timestamp('updated_at');
        table.bigInteger('updated_by').references('id').inTable('users').onDelete('SET NULL');
        table.integer('version').notNullable().defaultTo(1);

        // Broad grants reference the enabled switch as part of their foreign key.
        table.unique(['module_id', 'user_sharing_enabled']);
        table.unique(['module_id', 'group_sharing_enabled']);
    });
};

exports.down = async function (knex) {
    await knex.schema.dropTableIfExists('sharing_rules');
};

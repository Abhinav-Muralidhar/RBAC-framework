/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
    await knex.schema.createTable('sharing_grants', (table) => {
        table.bigIncrements('id').primary();
        table.bigInteger('module_id').notNullable().references('module_id').inTable('sharing_rules').onDelete('RESTRICT');
        table.bigInteger('source_user_id').references('id').inTable('users').onDelete('RESTRICT');
        table.bigInteger('source_group_id').references('id').inTable('groups').onDelete('RESTRICT');
        table.bigInteger('record_id');
        table.bigInteger('target_user_id').references('id').inTable('users').onDelete('RESTRICT');
        table.bigInteger('target_group_id').references('id').inTable('groups').onDelete('RESTRICT');
        table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
        table.bigInteger('created_by').notNullable().references('id').inTable('users').onDelete('RESTRICT');

        table.check('num_nonnulls(source_user_id, source_group_id, record_id) = 1');
        table.check('num_nonnulls(target_user_id, target_group_id) = 1');
        table.check(`record_id IS NOT NULL
            OR (source_user_id IS NOT NULL AND target_user_id IS NOT NULL AND source_user_id <> target_user_id)
            OR (source_group_id IS NOT NULL AND target_group_id IS NOT NULL)`);

        // NULL skips the switch FK for record invitations while the module FK still applies.
        table.specificType('requires_user', 'boolean GENERATED ALWAYS AS (CASE WHEN source_user_id IS NOT NULL THEN true END) STORED');
        table.specificType('requires_group', 'boolean GENERATED ALWAYS AS (CASE WHEN source_group_id IS NOT NULL THEN true END) STORED');
        table.foreign(['module_id', 'requires_user']).references(['module_id', 'user_sharing_enabled']).inTable('sharing_rules');
        table.foreign(['module_id', 'requires_group']).references(['module_id', 'group_sharing_enabled']).inTable('sharing_rules');

        table.unique(['module_id', 'target_user_id', 'source_user_id'], {
            predicate: knex.whereNotNull('source_user_id'),
        });
        table.unique(['module_id', 'target_group_id', 'source_group_id'], {
            predicate: knex.whereNotNull('source_group_id'),
        });
        table.unique(['module_id', 'target_user_id', 'record_id'], {
            predicate: knex.whereNotNull('record_id').whereNotNull('target_user_id'),
        });
        table.unique(['module_id', 'target_group_id', 'record_id'], {
            predicate: knex.whereNotNull('record_id').whereNotNull('target_group_id'),
        });
        table.index(['module_id', 'record_id'], 'sharing_grants_record_idx', {
            predicate: knex.whereNotNull('record_id'),
        });
    });
};

exports.down = async function (knex) {
    await knex.schema.dropTableIfExists('sharing_grants');
};

import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261223164908 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "partially_setting" ("id" text not null, "checkout_label" text null, "show_partially_icon" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "partially_setting_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_partially_setting_deleted_at" ON "partially_setting" ("deleted_at") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "partially_setting" cascade;`);
  }

}

using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Quotes.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPlatformRole : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "PlatformRole",
                table: "Users",
                type: "nvarchar(32)",
                maxLength: 32,
                nullable: false,
                defaultValue: "None");

            migrationBuilder.Sql(
                "UPDATE [Users] SET [PlatformRole] = N'PlatformAdmin' WHERE [IsSuperAdmin] = 1;");

            migrationBuilder.DropColumn(
                name: "IsSuperAdmin",
                table: "Users");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "IsSuperAdmin",
                table: "Users",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.Sql(
                "UPDATE [Users] SET [IsSuperAdmin] = 1 WHERE [PlatformRole] = N'PlatformAdmin';");

            migrationBuilder.DropColumn(
                name: "PlatformRole",
                table: "Users");
        }
    }
}

using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Quotes.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class Phase5SunatOutbox : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CreditInstallmentsJson",
                table: "Receipts",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CustomFieldsJson",
                table: "Receipts",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "DetractionAmountMinor",
                table: "Receipts",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DetractionCode",
                table: "Receipts",
                type: "nvarchar(10)",
                maxLength: 10,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "DetractionRateBps",
                table: "Receipts",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "IdempotencyKey",
                table: "Receipts",
                type: "nvarchar(128)",
                maxLength: 128,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "NextRetryAtUtc",
                table: "Receipts",
                type: "datetime2(3)",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "RetryCount",
                table: "Receipts",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "SunatEnvironment",
                table: "Receipts",
                type: "nvarchar(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "BETA");

            migrationBuilder.AddColumn<string>(
                name: "SunatHumanMessage",
                table: "Receipts",
                type: "nvarchar(2000)",
                maxLength: 2000,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SunatResponseCode",
                table: "Receipts",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "TaxAffectationSunatCode",
                table: "ReceiptItems",
                type: "nvarchar(10)",
                maxLength: 10,
                nullable: false,
                defaultValue: "10");

            migrationBuilder.AddColumn<string>(
                name: "UnitSunatCode",
                table: "ReceiptItems",
                type: "nvarchar(10)",
                maxLength: 10,
                nullable: false,
                defaultValue: "NIU");

            migrationBuilder.CreateTable(
                name: "CompanyFiscalConfigs",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CompanyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Ruc = table.Column<string>(type: "nvarchar(11)", maxLength: 11, nullable: false),
                    SolUserEncrypted = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    SolPasswordEncrypted = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    PfxBlobEncrypted = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    PfxPasswordEncrypted = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CertificateSubject = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    CertificateExpiresAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    Environment = table.Column<string>(type: "nvarchar(16)", maxLength: 16, nullable: false),
                    ProviderType = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    LastConnectionTestAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    LastConnectionOk = table.Column<bool>(type: "bit", nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CompanyFiscalConfigs", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CompanyFiscalConfigs_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "FiscalOutboxMessages",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CompanyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AggregateType = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    AggregateId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Action = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    Attempts = table.Column<int>(type: "int", nullable: false),
                    MaxAttempts = table.Column<int>(type: "int", nullable: false),
                    NextAttemptAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    LastErrorCode = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    LastErrorMessage = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    ProcessedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_FiscalOutboxMessages", x => x.Id);
                    table.ForeignKey(
                        name: "FK_FiscalOutboxMessages_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "SunatDailySummaries",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SummaryType = table.Column<string>(type: "nvarchar(8)", maxLength: 8, nullable: false),
                    ReferenceDate = table.Column<DateTime>(type: "date", nullable: false),
                    Correlative = table.Column<int>(type: "int", nullable: false),
                    Identifier = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    TicketNumber = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    TaxStatus = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    XmlUrl = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    CdrUrl = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    IncludedReceiptIdsJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    CompanyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Version = table.Column<int>(type: "int", nullable: false, defaultValue: 1),
                    DeletedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SunatDailySummaries", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SunatDailySummaries_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "UX_Receipts_Company_IdempotencyKey",
                table: "Receipts",
                columns: new[] { "CompanyId", "IdempotencyKey" },
                unique: true,
                filter: "[IdempotencyKey] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_CompanyFiscalConfigs_CompanyId",
                table: "CompanyFiscalConfigs",
                column: "CompanyId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_FiscalOutboxMessages_CompanyId_Status",
                table: "FiscalOutboxMessages",
                columns: new[] { "CompanyId", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_FiscalOutboxMessages_Status_NextAttemptAtUtc",
                table: "FiscalOutboxMessages",
                columns: new[] { "Status", "NextAttemptAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_SunatDailySummaries_CompanyId_UpdatedAtUtc_Id",
                table: "SunatDailySummaries",
                columns: new[] { "CompanyId", "UpdatedAtUtc", "Id" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CompanyFiscalConfigs");

            migrationBuilder.DropTable(
                name: "FiscalOutboxMessages");

            migrationBuilder.DropTable(
                name: "SunatDailySummaries");

            migrationBuilder.DropIndex(
                name: "UX_Receipts_Company_IdempotencyKey",
                table: "Receipts");

            migrationBuilder.DropColumn(
                name: "CreditInstallmentsJson",
                table: "Receipts");

            migrationBuilder.DropColumn(
                name: "CustomFieldsJson",
                table: "Receipts");

            migrationBuilder.DropColumn(
                name: "DetractionAmountMinor",
                table: "Receipts");

            migrationBuilder.DropColumn(
                name: "DetractionCode",
                table: "Receipts");

            migrationBuilder.DropColumn(
                name: "DetractionRateBps",
                table: "Receipts");

            migrationBuilder.DropColumn(
                name: "IdempotencyKey",
                table: "Receipts");

            migrationBuilder.DropColumn(
                name: "NextRetryAtUtc",
                table: "Receipts");

            migrationBuilder.DropColumn(
                name: "RetryCount",
                table: "Receipts");

            migrationBuilder.DropColumn(
                name: "SunatEnvironment",
                table: "Receipts");

            migrationBuilder.DropColumn(
                name: "SunatHumanMessage",
                table: "Receipts");

            migrationBuilder.DropColumn(
                name: "SunatResponseCode",
                table: "Receipts");

            migrationBuilder.DropColumn(
                name: "TaxAffectationSunatCode",
                table: "ReceiptItems");

            migrationBuilder.DropColumn(
                name: "UnitSunatCode",
                table: "ReceiptItems");
        }
    }
}

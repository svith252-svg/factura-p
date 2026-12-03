using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Quotes.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class Phase2TemplatesAndQuotes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ServiceTemplates",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    CategoryName = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    IsDemo = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    CompanyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Version = table.Column<int>(type: "int", nullable: false, defaultValue: 1),
                    DeletedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ServiceTemplates", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ServiceTemplates_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Quotes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LocalCode = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    QuoteNumber = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: true),
                    ClientId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TemplateId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ProjectName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    ProjectAddress = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    Status = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    CurrencyIso = table.Column<string>(type: "nvarchar(3)", maxLength: 3, nullable: false),
                    CurrencyDecimals = table.Column<int>(type: "int", nullable: false),
                    TaxMode = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    TaxRateBps = table.Column<int>(type: "int", nullable: false),
                    SubtotalMinor = table.Column<long>(type: "bigint", nullable: false),
                    LineDiscountTotalMinor = table.Column<long>(type: "bigint", nullable: false),
                    GlobalDiscountType = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    GlobalDiscountBps = table.Column<int>(type: "int", nullable: false),
                    GlobalDiscountMinor = table.Column<long>(type: "bigint", nullable: false),
                    AdditionalChargesMinor = table.Column<long>(type: "bigint", nullable: false),
                    TaxableBaseMinor = table.Column<long>(type: "bigint", nullable: false),
                    TaxAmountMinor = table.Column<long>(type: "bigint", nullable: false),
                    TotalFinalMinor = table.Column<long>(type: "bigint", nullable: false),
                    IssuedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    ValidUntilUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    ValidityDays = table.Column<int>(type: "int", nullable: false),
                    Notes = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    SnapshotJson = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    IsDemo = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    CompanyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Version = table.Column<int>(type: "int", nullable: false, defaultValue: 1),
                    DeletedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Quotes", x => x.Id);
                    table.CheckConstraint("CK_Quotes_SnapshotJson", "[SnapshotJson] IS NULL OR ISJSON([SnapshotJson]) = 1");
                    table.ForeignKey(
                        name: "FK_Quotes_Clients_ClientId",
                        column: x => x.ClientId,
                        principalTable: "Clients",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Quotes_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Quotes_ServiceTemplates_TemplateId",
                        column: x => x.TemplateId,
                        principalTable: "ServiceTemplates",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_Quotes_Users_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "TemplateConditions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ServiceTemplateId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CommercialConditionId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Title = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    Body = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: false),
                    DisplayOrder = table.Column<int>(type: "int", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TemplateConditions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_TemplateConditions_CommercialConditions_CommercialConditionId",
                        column: x => x.CommercialConditionId,
                        principalTable: "CommercialConditions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_TemplateConditions_ServiceTemplates_ServiceTemplateId",
                        column: x => x.ServiceTemplateId,
                        principalTable: "ServiceTemplates",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "TemplateItems",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ServiceTemplateId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ProductId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    ConceptType = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    InclusionRule = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    Unit = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    QuantityFormula = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    DefaultQuantity = table.Column<decimal>(type: "decimal(18,4)", nullable: false),
                    ApplyWaste = table.Column<bool>(type: "bit", nullable: false),
                    WasteBps = table.Column<int>(type: "int", nullable: false),
                    RoundingMode = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    CommercialStep = table.Column<decimal>(type: "decimal(18,4)", nullable: true),
                    RoundingDecimals = table.Column<int>(type: "int", nullable: true),
                    DefaultUnitPriceMinor = table.Column<long>(type: "bigint", nullable: false),
                    TaxAffectation = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    IsEligibleForGlobalDiscount = table.Column<bool>(type: "bit", nullable: false),
                    DisplayOrder = table.Column<int>(type: "int", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TemplateItems", x => x.Id);
                    table.ForeignKey(
                        name: "FK_TemplateItems_Products_ProductId",
                        column: x => x.ProductId,
                        principalTable: "Products",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_TemplateItems_ServiceTemplates_ServiceTemplateId",
                        column: x => x.ServiceTemplateId,
                        principalTable: "ServiceTemplates",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "TemplateVariables",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ServiceTemplateId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Key = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    Label = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    Unit = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    IsDerived = table.Column<bool>(type: "bit", nullable: false),
                    Formula = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    DefaultValue = table.Column<decimal>(type: "decimal(18,4)", nullable: false),
                    MinValue = table.Column<decimal>(type: "decimal(18,4)", nullable: true),
                    MaxValue = table.Column<decimal>(type: "decimal(18,4)", nullable: true),
                    DisplayOrder = table.Column<int>(type: "int", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TemplateVariables", x => x.Id);
                    table.ForeignKey(
                        name: "FK_TemplateVariables_ServiceTemplates_ServiceTemplateId",
                        column: x => x.ServiceTemplateId,
                        principalTable: "ServiceTemplates",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "QuoteConditions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    QuoteId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Title = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    Body = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: false),
                    DisplayOrder = table.Column<int>(type: "int", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_QuoteConditions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_QuoteConditions_Quotes_QuoteId",
                        column: x => x.QuoteId,
                        principalTable: "Quotes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "QuoteDimensions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    QuoteId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Key = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    Label = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    Unit = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    IsDerived = table.Column<bool>(type: "bit", nullable: false),
                    IsManualOverride = table.Column<bool>(type: "bit", nullable: false),
                    Formula = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    Value = table.Column<decimal>(type: "decimal(18,4)", nullable: false),
                    DisplayOrder = table.Column<int>(type: "int", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_QuoteDimensions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_QuoteDimensions_Quotes_QuoteId",
                        column: x => x.QuoteId,
                        principalTable: "Quotes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "QuoteDiscounts",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    QuoteId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Description = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    DiscountType = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    PercentageBps = table.Column<int>(type: "int", nullable: false),
                    AmountMinor = table.Column<long>(type: "bigint", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_QuoteDiscounts", x => x.Id);
                    table.ForeignKey(
                        name: "FK_QuoteDiscounts_Quotes_QuoteId",
                        column: x => x.QuoteId,
                        principalTable: "Quotes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "QuoteItems",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    QuoteId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TemplateItemId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ProductId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    ConceptType = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    InclusionRule = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    Unit = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    FormulaUsed = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    BaseQuantity = table.Column<decimal>(type: "decimal(18,4)", nullable: false),
                    ApplyWaste = table.Column<bool>(type: "bit", nullable: false),
                    WasteBps = table.Column<int>(type: "int", nullable: false),
                    QuantityWithWaste = table.Column<decimal>(type: "decimal(18,4)", nullable: false),
                    RoundingMode = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    CommercialStep = table.Column<decimal>(type: "decimal(18,4)", nullable: true),
                    RoundingDecimals = table.Column<int>(type: "int", nullable: true),
                    FinalQuantity = table.Column<decimal>(type: "decimal(18,4)", nullable: false),
                    CatalogPurchasePriceMinor = table.Column<long>(type: "bigint", nullable: false),
                    OriginalUnitPriceMinor = table.Column<long>(type: "bigint", nullable: false),
                    AppliedUnitPriceMinor = table.Column<long>(type: "bigint", nullable: false),
                    LineDiscountType = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    LineDiscountBps = table.Column<int>(type: "int", nullable: false),
                    LineDiscountMinor = table.Column<long>(type: "bigint", nullable: false),
                    LineGrossMinor = table.Column<long>(type: "bigint", nullable: false),
                    LineNetMinor = table.Column<long>(type: "bigint", nullable: false),
                    TaxAffectation = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    IsIncluded = table.Column<bool>(type: "bit", nullable: false),
                    ExclusionReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    IsManual = table.Column<bool>(type: "bit", nullable: false),
                    IsQuantityManual = table.Column<bool>(type: "bit", nullable: false),
                    IsEligibleForGlobalDiscount = table.Column<bool>(type: "bit", nullable: false),
                    DisplayOrder = table.Column<int>(type: "int", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_QuoteItems", x => x.Id);
                    table.ForeignKey(
                        name: "FK_QuoteItems_Products_ProductId",
                        column: x => x.ProductId,
                        principalTable: "Products",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_QuoteItems_Quotes_QuoteId",
                        column: x => x.QuoteId,
                        principalTable: "Quotes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "QuotePaymentSchedules",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    QuoteId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    InstallmentNumber = table.Column<int>(type: "int", nullable: false),
                    Title = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    PercentageBps = table.Column<int>(type: "int", nullable: false),
                    DueAmountMinor = table.Column<long>(type: "bigint", nullable: false),
                    PaidAmountMinor = table.Column<long>(type: "bigint", nullable: false),
                    DueDateUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    Status = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    CompanyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Version = table.Column<int>(type: "int", nullable: false, defaultValue: 1),
                    DeletedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_QuotePaymentSchedules", x => x.Id);
                    table.ForeignKey(
                        name: "FK_QuotePaymentSchedules_Companies_CompanyId",
                        column: x => x.CompanyId,
                        principalTable: "Companies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_QuotePaymentSchedules_Quotes_QuoteId",
                        column: x => x.QuoteId,
                        principalTable: "Quotes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "TemplateItemDependencies",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ServiceTemplateId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SourceItemId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    DependentItemId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RelationType = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    FactorOrFormula = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    IsMandatory = table.Column<bool>(type: "bit", nullable: false),
                    UpdatePolicy = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_TemplateItemDependencies", x => x.Id);
                    table.ForeignKey(
                        name: "FK_TemplateItemDependencies_ServiceTemplates_ServiceTemplateId",
                        column: x => x.ServiceTemplateId,
                        principalTable: "ServiceTemplates",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_TemplateItemDependencies_TemplateItems_DependentItemId",
                        column: x => x.DependentItemId,
                        principalTable: "TemplateItems",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_TemplateItemDependencies_TemplateItems_SourceItemId",
                        column: x => x.SourceItemId,
                        principalTable: "TemplateItems",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_QuoteConditions_QuoteId",
                table: "QuoteConditions",
                column: "QuoteId");

            migrationBuilder.CreateIndex(
                name: "IX_QuoteDimensions_QuoteId",
                table: "QuoteDimensions",
                column: "QuoteId");

            migrationBuilder.CreateIndex(
                name: "IX_QuoteDiscounts_QuoteId",
                table: "QuoteDiscounts",
                column: "QuoteId");

            migrationBuilder.CreateIndex(
                name: "IX_QuoteItems_ProductId",
                table: "QuoteItems",
                column: "ProductId");

            migrationBuilder.CreateIndex(
                name: "IX_QuoteItems_QuoteId",
                table: "QuoteItems",
                column: "QuoteId");

            migrationBuilder.CreateIndex(
                name: "IX_QuotePaymentSchedules_CompanyId_UpdatedAtUtc_Id",
                table: "QuotePaymentSchedules",
                columns: new[] { "CompanyId", "UpdatedAtUtc", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_QuotePaymentSchedules_QuoteId",
                table: "QuotePaymentSchedules",
                column: "QuoteId");

            migrationBuilder.CreateIndex(
                name: "IX_Quotes_ClientId",
                table: "Quotes",
                column: "ClientId");

            migrationBuilder.CreateIndex(
                name: "IX_Quotes_CompanyId_UpdatedAtUtc_Id",
                table: "Quotes",
                columns: new[] { "CompanyId", "UpdatedAtUtc", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_Quotes_CreatedByUserId",
                table: "Quotes",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_Quotes_TemplateId",
                table: "Quotes",
                column: "TemplateId");

            migrationBuilder.CreateIndex(
                name: "UX_Quotes_OfficialNumber",
                table: "Quotes",
                columns: new[] { "CompanyId", "QuoteNumber" },
                unique: true,
                filter: "[QuoteNumber] IS NOT NULL AND [DeletedAtUtc] IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_ServiceTemplates_CompanyId_UpdatedAtUtc_Id",
                table: "ServiceTemplates",
                columns: new[] { "CompanyId", "UpdatedAtUtc", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_TemplateConditions_CommercialConditionId",
                table: "TemplateConditions",
                column: "CommercialConditionId");

            migrationBuilder.CreateIndex(
                name: "IX_TemplateConditions_ServiceTemplateId",
                table: "TemplateConditions",
                column: "ServiceTemplateId");

            migrationBuilder.CreateIndex(
                name: "IX_TemplateItemDependencies_DependentItemId",
                table: "TemplateItemDependencies",
                column: "DependentItemId");

            migrationBuilder.CreateIndex(
                name: "IX_TemplateItemDependencies_ServiceTemplateId",
                table: "TemplateItemDependencies",
                column: "ServiceTemplateId");

            migrationBuilder.CreateIndex(
                name: "IX_TemplateItemDependencies_SourceItemId",
                table: "TemplateItemDependencies",
                column: "SourceItemId");

            migrationBuilder.CreateIndex(
                name: "IX_TemplateItems_ProductId",
                table: "TemplateItems",
                column: "ProductId");

            migrationBuilder.CreateIndex(
                name: "IX_TemplateItems_ServiceTemplateId",
                table: "TemplateItems",
                column: "ServiceTemplateId");

            migrationBuilder.CreateIndex(
                name: "IX_TemplateVariables_ServiceTemplateId_Key",
                table: "TemplateVariables",
                columns: new[] { "ServiceTemplateId", "Key" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "QuoteConditions");

            migrationBuilder.DropTable(
                name: "QuoteDimensions");

            migrationBuilder.DropTable(
                name: "QuoteDiscounts");

            migrationBuilder.DropTable(
                name: "QuoteItems");

            migrationBuilder.DropTable(
                name: "QuotePaymentSchedules");

            migrationBuilder.DropTable(
                name: "TemplateConditions");

            migrationBuilder.DropTable(
                name: "TemplateItemDependencies");

            migrationBuilder.DropTable(
                name: "TemplateVariables");

            migrationBuilder.DropTable(
                name: "Quotes");

            migrationBuilder.DropTable(
                name: "TemplateItems");

            migrationBuilder.DropTable(
                name: "ServiceTemplates");
        }
    }
}

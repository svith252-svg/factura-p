using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using Quotes.Api.Auth;
using Quotes.Api.Configuracion;
using Quotes.Api.Middlewares;
using Quotes.Application;
using Quotes.Application.Abstractions;
using Quotes.Application.Common;
using Quotes.Domain.Enums;
using Quotes.Infrastructure;
using Quotes.Infrastructure.Auth;
using Quotes.Infrastructure.Persistence;

CargadorArchivoEntorno.Cargar();

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUser, HttpCurrentUser>();
builder.Services.AddCors(options =>
{
    options.AddPolicy("DevWeb", policy =>
        policy.WithOrigins(
                "http://localhost:8081",
                "http://127.0.0.1:8081",
                "http://localhost:19006",
                "http://localhost:3000")
            .AllowAnyHeader()
            .AllowAnyMethod());
});

builder.Services.AddApplication();
builder.Services.AddInfrastructure(builder.Configuration);

builder.Services.AddControllers()
    .AddJsonOptions(options => JsonDefaults.Configure(options.JsonSerializerOptions));

var jwtOptions = builder.Configuration.GetSection(JwtOptions.SectionName).Get<JwtOptions>() ?? new JwtOptions();
if (string.IsNullOrWhiteSpace(jwtOptions.SigningKey) || jwtOptions.SigningKey.Length < 32)
{
    throw new InvalidOperationException("Configura Jwt:SigningKey (minimo 32 caracteres) antes de iniciar la API.");
}

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwtOptions.Issuer,
            ValidateAudience = true,
            ValidAudience = jwtOptions.Audience,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtOptions.SigningKey)),
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(15)
        };
    });

builder.Services.AddAuthorization(options =>
{
    options.AddPolicy(AuthorizationPolicies.AdminOnly,
        p => p.RequireRole(nameof(UserRole.Admin)));
    options.AddPolicy(AuthorizationPolicies.CanManageClients,
        p => p.RequireRole(nameof(UserRole.Admin), nameof(UserRole.Cotizador)));
    options.AddPolicy(AuthorizationPolicies.CanUploadMedia,
        p => p.RequireRole(nameof(UserRole.Admin), nameof(UserRole.Cotizador), nameof(UserRole.Cajero)));
    options.AddPolicy(AuthorizationPolicies.CanAcceptQuotes,
        p => p.RequireRole(nameof(UserRole.Admin), nameof(UserRole.Cotizador), nameof(UserRole.Cajero)));
    options.AddPolicy(AuthorizationPolicies.CanManageCash,
        p => p.RequireRole(nameof(UserRole.Admin), nameof(UserRole.Cajero)));
    options.AddPolicy(AuthorizationPolicies.CanRecordCashMovement,
        p => p.RequireRole(nameof(UserRole.Admin), nameof(UserRole.Cotizador), nameof(UserRole.Cajero)));
});

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.SwaggerDoc("v1", new OpenApiInfo { Title = "Quotes System API", Version = "v1" });
    var scheme = new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
        Description = "Ingresa el Access Token JWT."
    };
    options.AddSecurityDefinition("Bearer", scheme);
    options.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" }
            },
            Array.Empty<string>()
        }
    });
});

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.UseCors("DevWeb");
    app.Use(async (context, next) =>
    {
        context.Response.Headers["Cross-Origin-Resource-Policy"] = "cross-origin";
        await next();
    });
}

app.UseMiddleware<ExceptionHandlingMiddleware>();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();

    await using var scope = app.Services.CreateAsyncScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await db.Database.MigrateAsync();
    var seeder = scope.ServiceProvider.GetRequiredService<DevDataSeeder>();
    await seeder.SeedAsync();
}

app.UseStaticFiles();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

app.Run();

public partial class Program { }

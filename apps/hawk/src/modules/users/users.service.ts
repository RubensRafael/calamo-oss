import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateUserDto, UpdateUserDto } from './users.dto';
import { User } from '@calamo/db';
import { PrismaService } from 'src/modules/shared/prisma.service';
import { FieldsErr, SimpleErr } from 'src/errors/err';
import bcrypt from 'bcrypt';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async findOne(id: string): Promise<User | null> {
    return await this.prisma.user.findFirst({ where: { id } });
  }

  async createUser(dto: CreateUserDto): Promise<User> {
    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (existingUser) {
      throw FieldsErr({ email: 'Email already in use' });
    }
    const user = await this.prisma.user.create({
      data: { ...dto, password: await this.encryptPassword(dto.password) },
    });
    return user;
  }

  async loginUser(email: string, password: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw SimpleErr('Invalid credentials');
    }
    const isPasswordValid = await this.comparePassword(password, user.password);
    if (!isPasswordValid) {
      throw SimpleErr('Invalid credentials');
    }
    return user;
  }

  async getUserTeams(userId: string) {
    const userTeams = await this.prisma.teamMember.findMany({
      where: { userId },
      include: {
        team: {
          select: {
            name: true,
            id: true,
            slug: true,
            createdAt: true,
          },
        },
      },
    });

    return userTeams;
  }

  async updateMe(userId: string, dto: UpdateUserDto): Promise<User> {
    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!existing) {
      throw new NotFoundException('User not found');
    }

    if (dto.email && dto.email !== existing.email) {
      const isAvailable = await this.checkEmailAvailability(dto.email);
      if (!isAvailable) {
        throw FieldsErr({ email: 'Email already in use' });
      }
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...dto,
      },
    });
    return updated;
  }

  private async encryptPassword(password: string) {
    return bcrypt.hash(password, 10).catch(() => {
      throw new Error('failed to encrypt password');
    });
  }

  private async comparePassword(passwordInput: string, passwordHash: string) {
    return bcrypt.compare(passwordInput, passwordHash);
  }

  private async checkEmailAvailability(email: string) {
    return await this.prisma.user
      .findUnique({ where: { email } })
      .then((user) => !user);
  }
}

import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import { UsersRepository } from "src/shared/database/repositories/users.repositories";
import { UpdateMeDto } from "./dto/update-me.dto";

@Injectable()
export class UsersService {
  constructor(private readonly usersRepo: UsersRepository) {}

  async getUserById(userId: string) {
    const user = await this.usersRepo.findUnique({
      where: { id: userId },
      omit: { password: true },
    });

    if (!user) throw new NotFoundException("User not found");

    return { me: user };
  }

  async updateUser(userId: string, updateMeDto: UpdateMeDto) {
    await this.getUserById(userId);

    if (updateMeDto.email) {
      const emailOwner = await this.usersRepo.findUnique({
        where: { email: updateMeDto.email },
        select: { id: true },
      });

      if (emailOwner && emailOwner.id !== userId) {
        throw new ConflictException("This email is a already in use");
      }
    }

    const user = await this.usersRepo.update({
      where: { id: userId },
      data: {
        name: updateMeDto.name,
        email: updateMeDto.email,
        course: updateMeDto.course,
        campus: updateMeDto.campus,
        avatarUrl: updateMeDto.avatarUrl,
        bio: updateMeDto.bio,
        defaultUserPrompt: updateMeDto.defaultUserPrompt,
      },
      omit: { password: true },
    });

    return { me: user };
  }

  async findAllUsers() {
    const users = await this.usersRepo.findMany({
      orderBy: { createdAt: "asc" },
      omit: { password: true },
    });

    return { users };
  }

  async findUserById(userId: string) {
    const user = await this.usersRepo.findUnique({
      where: { id: userId },
      omit: { password: true },
    });

    if (!user) throw new NotFoundException("User not found");

    return { user };
  }

  async deleteUser(adminId: string, userIdToDelete: string) {
    const admin = await this.usersRepo.findUnique({
      where: { id: adminId },
      select: { role: true },
    });

    if (!admin || admin.role !== "admin") {
      throw new ForbiddenException(
        "Acesso negado. Apenas administradores podem excluir usuários.",
      );
    }

    const userToDelete = await this.usersRepo.findUnique({
      where: { id: userIdToDelete },
      select: { id: true },
    });

    if (!userToDelete) throw new NotFoundException("User not found");

    await this.usersRepo.delete({
      where: { id: userIdToDelete },
    });

    return null;
  }
}
